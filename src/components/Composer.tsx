'use client';

import { useEffect, useRef, useState } from 'react';
import { IconSendPlane } from './icons';

const DRAFT = 'mn_draft';

export function Composer({ placeholder, onSubmit }: { placeholder: string; onSubmit: (body: string) => void }) {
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
    <form
      className="flex flex-none items-end gap-2 border-t border-line bg-bg px-3 pt-2.5 pb-2.5 md:gap-3 md:px-12 md:pt-4 md:pb-6"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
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
        placeholder={placeholder}
        className="pillinput max-h-[180px] min-h-12 flex-1 resize-none px-5 py-3 text-[16px] leading-6 placeholder:text-faint md:min-h-14 md:px-6 md:py-[15px] md:text-[18px]"
      />
      <button type="submit" disabled={!value.trim()} aria-label="Guardar nota" className="roundbtn h-12 w-12 md:h-14 md:w-14">
        <IconSendPlane width={22} height={22} />
      </button>
    </form>
  );
}
