'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconClose } from './icons';

export function Dialog({ title, onClose, children, wide, top, lockBackdrop }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; top?: boolean; lockBackdrop?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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
      onClick={(e) => {
        if (!lockBackdrop && e.target === ref.current) onClose();
      }}
      className={`${top ? 'mx-auto mt-[6dvh] mb-auto' : 'm-auto'} max-h-[88dvh] w-[calc(100%-24px)] ${wide ? 'max-w-lg' : 'max-w-sm'} overflow-visible rounded-2xl border border-line-strong bg-bg p-0 shadow-2xl`}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={titleId} className="text-[15px] font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface">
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
