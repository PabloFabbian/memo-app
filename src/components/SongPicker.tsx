'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconClose } from './icons';

export function SongPicker({ title, count, onClose, controls, children }: { title: string; count: number; onClose: () => void; controls: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [fit, setFit] = useState<CSSProperties>({ height: '86dvh' });

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const measure = () => setFit({ height: Math.min(vv.height * 0.86, vv.height - 8), bottom: window.innerHeight - vv.offsetTop - vv.height });
    measure();
    vv.addEventListener('resize', measure);
    vv.addEventListener('scroll', measure);
    return () => {
      vv.removeEventListener('resize', measure);
      vv.removeEventListener('scroll', measure);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label="Elegir canción"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="fixed inset-x-0 m-0 mt-auto flex w-full max-w-none flex-col overflow-hidden rounded-t-2xl border border-b-0 border-line-strong bg-bg p-0 shadow-2xl"
      style={{ ...fit, bottom: fit.bottom ?? 0, top: 'auto' }}
    >
      <div className="flex flex-none items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-[15px] font-semibold">
          {title}
          <span className="pl-2 text-[13px] font-normal text-muted">{count}</span>
        </h2>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface">
          <IconClose />
        </button>
      </div>
      <div role="group" aria-label="Canciones" className="scroll-thin flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-3 py-2">
        {children}
      </div>
      <div className="flex flex-none flex-col gap-2 border-t border-line bg-bg px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{controls}</div>
    </dialog>
  );
}
