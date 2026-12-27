'use client';

import { useEffect, useRef, useState } from 'react';
import { getSemanaShare, saveSemanaShare } from '@/lib/client/api';
import { SHARE_TITLE_MAX, type SemanaShare } from '@/lib/semanaShare';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconCheck } from './icons';

type Change = { enabled?: boolean; names?: boolean; title?: string; regenerate?: boolean };

export function SemanaShareDialog({ onClose, onToast }: { onClose: () => void; onToast: (message: string) => void }) {
  const [share, setShare] = useState<SemanaShare | null | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useRef(onToast);
  toast.current = onToast;

  useEffect(() => {
    let alive = true;
    getSemanaShare()
      .then((r) => {
        if (!alive) return;
        setShare(r.share);
        setTitle(r.share?.title ?? '');
      })
      .catch(() => {
        if (alive) toast.current('No se pudo cargar el link. Revisá la conexión.');
      });
    return () => {
      alive = false;
    };
  }, []);

  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const apply = (change: Change) => {
    pending.current += 1;
    setBusy(true);
    queue.current = queue.current.then(async () => {
      try {
        const r = await saveSemanaShare(change);
        setShare(r.share);
        setTitle((current) => (change.title === undefined ? (r.share ? current : '') : (r.share?.title ?? '')));
      } catch {
        toast.current('No se pudo guardar el cambio. Probá de nuevo.');
      } finally {
        pending.current -= 1;
        if (pending.current === 0) setBusy(false);
      }
    });
    return queue.current;
  };

  const url = share ? `${window.location.origin}/s/${share.token}` : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      onToast('Link copiado');
    } catch {
      onToast('No se pudo copiar. Mantené apretado el link para copiarlo.');
    }
  };
  const send = async () => {
    try {
      await navigator.share({ title: share?.title || 'Mi disponibilidad', url });
    } catch {}
  };

  return (
    <Dialog title="Compartir mis horarios" onClose={onClose} busy={busy}>
      {share === undefined ? (
        <p className="text-[14px] text-muted">Cargando…</p>
      ) : share === null ? (
        <div className="flex flex-col gap-4">
          <p className="text-[15px]">Creás un link y cualquiera que lo tenga ve tu semana: qué franjas están libres y cuáles ocupadas. No necesitan cuenta ni contraseña y no pueden cambiar nada.</p>
          <p className="text-[13px] text-muted">Podés dejar de compartir cuando quieras y el link deja de funcionar.</p>
          <button type="button" className={primaryButton} disabled={busy} onClick={() => void apply({ enabled: true })}>
            Crear link
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-[13px] text-muted" htmlFor="share-url">
              Link para compartir
            </label>
            <input id="share-url" readOnly className={fieldClass} value={url} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex gap-2">
              <button type="button" className={`${primaryButton} flex-1`} onClick={() => void copy()}>
                Copiar
              </button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button type="button" className={`${quietButton} flex-1`} onClick={() => void send()}>
                  Compartir
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[13px] text-muted" htmlFor="share-title">
              Título (opcional)
            </label>
            <input
              id="share-title"
              className={fieldClass}
              value={title}
              maxLength={SHARE_TITLE_MAX}
              placeholder="Mi disponibilidad"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                if (title.trim() !== share.title) void apply({ title });
              }}
            />
          </div>

          <button type="button" role="checkbox" aria-checked={share.names} onClick={() => void apply({ names: !share.names })} className="flex min-h-14 w-full items-center gap-3 rounded-[var(--rc)] py-2 text-left hover:bg-surface">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">Mostrar el nombre de cada actividad</span>
              <span className="block text-[13px] text-muted">Apagado, solo ven Libre u Ocupado.</span>
            </span>
            <span aria-hidden="true" className={`grid h-6 w-6 flex-none place-items-center rounded-md border ${share.names ? 'border-fg bg-btn text-btn-fg' : 'border-line-strong'}`}>
              {share.names && <IconCheck width={14} height={14} />}
            </span>
          </button>

          <div className="flex flex-col gap-1 border-t border-line pt-3">
            <button type="button" className="min-h-11 rounded-lg px-2 text-left text-[14px] text-muted hover:bg-surface" disabled={busy} onClick={() => void apply({ regenerate: true })}>
              Generar un link nuevo (el anterior deja de funcionar)
            </button>
            <button type="button" className="min-h-11 rounded-lg px-2 text-left text-[14px] text-muted hover:bg-surface" disabled={busy} onClick={() => void apply({ enabled: false })}>
              Dejar de compartir
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
