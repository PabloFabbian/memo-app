'use client';

import { useEffect, useRef, useState } from 'react';
import { IconSend } from './icons';

const DRAFT = 'mn_draft';

export function Composer({ target, color, onSubmit }: { target: string | null; color: string | null; onSubmit: (body: string) => void }) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT);
      if (saved) setValue(saved);
    } catch {}
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const change = (next: string) => {
    setValue(next);
    try {
      if (next) localStorage.setItem(DRAFT, next);
      else localStorage.removeItem(DRAFT);
    } catch {}
  };

  const send = () => {
    const body = value.trim();
    if (!body) return;
    onSubmit(body);
    change('');
    ref.current?.focus();
  };

  return (
    <div className="border-t border-line bg-bg px-3 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6">
      <div className="mx-auto w-full max-w-3xl">
        {target && (
          <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[12px] text-muted" style={{ ['--a' as string]: color ?? 'var(--muted)' }}>
            <span className="dot h-2 w-2 rounded-full" />
            Se guarda en <span className="font-medium text-fg">{target}</span>
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-line-strong bg-bg p-1.5 pl-3.5 focus-within:border-fg">
          <textarea
            ref={ref}
            value={value}
            rows={1}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              const fine = window.matchMedia('(pointer: fine)').matches;
              if ((fine && !e.shiftKey) || e.metaKey || e.ctrlKey) {
                e.preventDefault();
                send();
              }
            }}
            aria-label="Nueva nota"
            placeholder="Escribí una nota…"
            className="max-h-[180px] min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-[16px] leading-6 text-fg placeholder:text-faint focus:outline-none"
          />
          <button
            type="button"
            onClick={send}
            disabled={!value.trim()}
            aria-label="Guardar nota"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-btn text-btn-fg disabled:opacity-30"
          >
            <IconSend />
          </button>
        </div>
      </div>
    </div>
  );
}
