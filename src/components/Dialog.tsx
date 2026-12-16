'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconClose } from './icons';

export function Dialog({ title, onClose, children, wide, huge, top, lockBackdrop, busy }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; huge?: boolean; top?: boolean; lockBackdrop?: boolean; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [lifted, setLifted] = useState<CSSProperties | undefined>(undefined);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const covered = window.innerHeight - vv.height > 120;
      setLifted(covered ? { margin: '0 auto', position: 'fixed', top: vv.offsetTop + 8, maxHeight: vv.height - 16 } : undefined);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={busy ? (e) => e.preventDefault() : undefined}
      style={lifted}
      onClick={(e) => {
        if (!lockBackdrop && !busy && e.target === ref.current) onClose();
      }}
      className={`${top ? 'mx-auto mt-[6dvh] mb-auto' : 'm-auto'} max-h-[88dvh] w-[calc(100%-24px)] ${huge ? 'max-w-3xl' : wide ? 'max-w-lg' : 'max-w-sm'} overflow-visible rounded-2xl border border-line-strong bg-bg p-0 shadow-2xl`}
    >
      <div className="flex max-h-[inherit] flex-col" style={lifted ? { maxHeight: lifted.maxHeight } : undefined}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={titleId} className="text-[15px] font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar" className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface disabled:opacity-40">
            <IconClose />
          </button>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  );
}

export const fieldClass =
  'w-full rounded-lg border border-line-strong bg-bg px-3 py-2.5 text-[15px] text-fg placeholder:text-faint focus:border-fg focus:outline-none';

export const primaryButton =
  'inline-flex h-10 items-center justify-center rounded-lg bg-btn px-4 text-[14px] font-medium text-btn-fg disabled:opacity-40';

export const quietButton = 'inline-flex h-10 items-center justify-center rounded-lg border border-line-strong px-4 text-[14px] font-medium hover:bg-surface';
