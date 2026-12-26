'use client';

import { useCallback, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react';
import type { NoteDto } from '@/lib/types';
import { IconBell, IconClose, IconCopy, IconPencil, IconTrash } from './icons';
import { copyText, NoteToolsContext, useContextMenu, type MenuEntry } from './NoteMenu';
import { useTooltip } from './tooltip';

const REVEAL = 112;
const OVERSHOOT = 14;
const SLOP = 6;
const SETTLE_MS = 420;

let current: { token: symbol; close: () => void } | null = null;

interface Gesture {
  id: number;
  x: number;
  y: number;
  base: number;
  mode: 'idle' | 'drag' | 'ignore';
}

function ActionButton({ label, danger, open, onClick, children }: { label: string; danger?: boolean; open: boolean; onClick: () => void; children: ReactNode }) {
  const { bind, node, hide } = useTooltip(label);

  useEffect(() => {
    if (!open) hide();
  }, [open, hide]);

  return (
    <>
      <button type="button" aria-label={label} className={`swipe-btn ${danger ? 'danger' : ''}`} onClick={onClick} {...bind}>
        {children}
      </button>
      {node}
    </>
  );
}

export interface SwipeRowProps {
  onEdit: () => void;
  onDelete: () => void;
  note?: NoteDto;
  copy?: string;
  disabled?: boolean;
  fill?: boolean;
  holdMenu?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function SwipeRow({ onEdit, onDelete, note, copy, disabled, fill, holdMenu = true, className = '', bodyClassName = '', children }: SwipeRowProps) {
  const tools = useContext(NoteToolsContext);
  const [open, setOpen] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null);
  const [settled, setSettled] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const latest = useRef(0);
  const swallow = useRef(false);
  const token = useRef(Symbol('swipe'));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheel = useRef({ sum: 0, at: 0 });

  const settleLater = useCallback(() => {
    setSettled(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSettled(true), SETTLE_MS);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setDragX(null);
    settleLater();
    if (current?.token === token.current) current = null;
  }, [settleLater]);

  const commit = useCallback(
    (next: boolean) => {
      if (!next) return close();
      if (current && current.token !== token.current) current.close();
      current = { token: token.current, close };
      setOpen(true);
      setDragX(null);
      settleLater();
    },
    [close, settleLater],
  );

  useEffect(() => {
    const own = token.current;
    return () => {
      if (current?.token === own) current = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
    };
  }, [open, close]);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.buttons !== 1) return;
    if ((e.target as HTMLElement).closest('input, textarea, select, audio, video, [data-noswipe]')) return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, base: open ? -REVEAL : 0, mode: 'idle' };
  };

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (document.body.classList.contains('dragging')) {
      gesture.current = null;
      return;
    }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.mode === 'idle') {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      const sideways = Math.abs(dx) > Math.abs(dy);
      const wrongWay = g.base === 0 && dx > 0;
      if (!sideways || wrongWay) {
        g.mode = 'ignore';
        return;
      }
      g.mode = 'drag';
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (g.mode !== 'drag') return;
    window.getSelection()?.removeAllRanges();
    latest.current = Math.min(OVERSHOOT, Math.max(-REVEAL - OVERSHOOT, g.base + dx));
    setDragX(Math.min(0, latest.current));
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (g.mode !== 'drag') return;
    swallow.current = true;
    setTimeout(() => {
      swallow.current = false;
    }, 80);
    if (cancelled) return commit(g.base !== 0);
    const moved = Math.min(0, latest.current) - g.base;
    commit(g.base === 0 ? moved < -REVEAL * 0.35 : !(moved > REVEAL * 0.25));
  };

  const scroll = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (disabled || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const now = Date.now();
    wheel.current = { sum: (now - wheel.current.at > 220 ? 0 : wheel.current.sum) + e.deltaX, at: now };
    if (wheel.current.sum > 70 && !open) {
      wheel.current.sum = 0;
      commit(true);
    } else if (wheel.current.sum < -70 && open) {
      wheel.current.sum = 0;
      commit(false);
    }
  };

  const entries = (selection: string): MenuEntry[] => {
    const whole = copy ?? note?.body ?? '';
    const put = (text: string, done: string) => void copyText(text).then((ok) => tools?.notify(ok ? done : 'No se pudo copiar.'));
    const list: MenuEntry[] = [];
    if (selection) list.push({ id: 'selection', label: 'Copiar selección', icon: <IconCopy />, run: () => put(selection, 'Selección copiada.') });
    if (whole) list.push({ id: 'copy', label: selection ? 'Copiar nota' : 'Copiar', icon: <IconCopy />, run: () => put(whole, 'Nota copiada.') });
    list.push({ id: 'edit', label: 'Editar', icon: <IconPencil />, run: onEdit });
    if (note && tools) list.push({ id: 'remind', label: 'Recordarme…', icon: <IconBell />, run: () => tools.remind(note) });
    list.push({ id: 'delete', label: 'Eliminar', icon: <IconTrash />, danger: true, run: onDelete });
    return list;
  };
  const menu = useContextMenu(entries, disabled, holdMenu);

  const offset = disabled ? 0 : (dragX ?? (open ? -REVEAL : 0));
  const clip = !disabled && (dragX !== null || open || !settled);
  const size = fill ? 'h-full' : '';

  return (
    <div ref={root} className={`swipe ${clip ? 'is-clipped' : ''} ${size} ${className}`} onWheel={scroll} onContextMenu={menu.onContextMenu}>
      {disabled ? null : (
        <div
          className="swipe-actions"
          onFocus={() => commit(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
          }}
        >
          <ActionButton
            label="Borrar"
            danger
            open={open}
            onClick={() => {
              close();
              onDelete();
            }}
          >
            <IconClose width={18} height={18} />
          </ActionButton>
          <ActionButton
            label="Editar"
            open={open}
            onClick={() => {
              close();
              onEdit();
            }}
          >
            <IconPencil width={18} height={18} />
          </ActionButton>
        </div>
      )}
      <div
        className={`swipe-body ${dragX !== null ? 'is-dragging' : ''} ${size} ${bodyClassName}`}
        style={{ transform: offset === 0 ? 'none' : `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          menu.touch.onPointerDown(e);
          down(e);
        }}
        onPointerMove={(e) => {
          menu.touch.onPointerMove(e);
          move(e);
        }}
        onPointerUp={(e) => {
          menu.touch.onPointerUp();
          end(e, false);
        }}
        onPointerCancel={(e) => {
          menu.touch.onPointerCancel();
          end(e, true);
        }}
        onDragStart={(e) => e.preventDefault()}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && e.propertyName === 'transform') setSettled(true);
        }}
        onClickCapture={(e) => {
          menu.touch.onClickCapture(e);
          if (e.isPropagationStopped()) return;
          if (swallow.current || open) {
            e.preventDefault();
            e.stopPropagation();
            if (open && !swallow.current) close();
          }
        }}
      >
        {children}
      </div>
      {menu.node}
    </div>
  );
}
