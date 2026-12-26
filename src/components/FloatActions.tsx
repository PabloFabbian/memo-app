'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface FloatAction {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  primary?: boolean;
  active?: boolean;
  badge?: number;
  disabled?: boolean;
}

export function FloatActions({ actions }: { actions: FloatAction[] }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  if (!host) return null;
  return createPortal(
    <div className="fa md:hidden" role="group" aria-label="Acciones">
      {actions.map((a) => (
        <button key={a.key} type="button" className="fa-btn" data-primary={a.primary || undefined} data-active={a.active || undefined} aria-label={a.label} aria-pressed={a.active} disabled={a.disabled} onClick={a.onClick}>
          {a.icon}
          {a.badge !== undefined && a.badge > 0 && <span className="fa-badge">{a.badge > 99 ? '99+' : a.badge}</span>}
        </button>
      ))}
    </div>,
    host,
  );
}
