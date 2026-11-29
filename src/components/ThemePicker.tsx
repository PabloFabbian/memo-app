'use client';

import { useState } from 'react';
import { applyTheme, currentTheme } from '@/lib/client/theme';
import { THEMES, type ThemeId } from '@/lib/themes';
import { Dialog } from './Dialog';
import { IconCheck } from './icons';

export function ThemePicker({ onClose }: { onClose: () => void }) {
  const [active, setActive] = useState<ThemeId>(() => currentTheme());

  return (
    <Dialog title="Tema" onClose={onClose}>
      <div role="radiogroup" aria-label="Tema" className="flex flex-col gap-2">
        {THEMES.map((t) => {
          const selected = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                applyTheme(t.id);
                setActive(t.id);
              }}
              className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left ${selected ? 'border-fg' : 'border-line hover:bg-surface'}`}
            >
              <span
                aria-hidden="true"
                className="relative grid h-11 w-16 shrink-0 place-items-center rounded-lg border text-[15px] font-semibold"
                style={{ background: t.bg, color: t.fg, borderColor: t.dark ? t.line : '#cfcfcf' }}
              >
                Aa
                <span className="absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full" style={{ background: t.accent }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{t.name}</span>
                <span className="block text-[13px] text-muted">{t.desc}</span>
              </span>
              {selected && <IconCheck />}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[13px] text-faint">Se recuerda en este dispositivo.</p>
    </Dialog>
  );
}
