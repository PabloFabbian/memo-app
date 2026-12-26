'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconPlus } from './icons';

export interface FloatAction {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  badge?: number;
}

export function FloatActions({ actions, label }: { actions: FloatAction[]; label: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  if (!host) return null;
  const single = actions.length === 1 ? actions[0] : null;
  return createPortal(
    <div className="fdial md:hidden">
      <div className="dial" data-open={open || undefined}>
        {!single && <div className="dial-scrim" aria-hidden="true" onClick={() => setOpen(false)} />}
        <button
          type="button"
          className="fab"
          aria-label={single ? single.label : open ? 'Cerrar menú' : label}
          aria-expanded={single ? undefined : open}
          aria-controls={single ? undefined : id}
          onClick={() => (single ? single.onClick() : setOpen((v) => !v))}
        >
          <IconPlus width={22} height={22} />
        </button>
        {!single && (
          <ul id={id} className="dial-list" aria-label={label}>
            {actions.map((a, i) => (
              <li key={a.key} className="dial-row" style={{ ['--i' as string]: actions.length - 1 - i }}>
                <button
                  type="button"
                  className="dial-item"
                  onClick={() => {
                    setOpen(false);
                    a.onClick();
                  }}
                >
                  <span className="dial-label">
                    {a.label}
                    {a.badge !== undefined && a.badge > 0 && <span className="dial-badge">{a.badge}</span>}
                  </span>
                  <span className="dial-ic new">{a.icon}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>,
    host,
  );
}
