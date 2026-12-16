'use client';

import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { NoteDto } from '@/lib/types';

export interface NoteTools {
  remind: (note: NoteDto) => void;
  notify: (message: string) => void;
}

export const NoteToolsContext = createContext<NoteTools | null>(null);

export interface MenuEntry {
  id: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  run: () => void;
}

interface Placement {
  touch?: boolean;
  x: number;
  y: number;
  keyboard: boolean;
  host: Element | null;
  entries: MenuEntry[];
}

const EDGE = 8;
const TOUCH_GAP_MS = 1500;
const KEY_GAP_MS = 800;
const LONG_PRESS_MS = 450;
const PRESS_SLOP = 10;
const SWALLOW_MS = 700;
const GRACE_MS = 700;
const NATIVE = 'input, textarea, select, audio, video, [contenteditable="true"], [data-noswipe]';

let lastTouch = 0;
let lastKey = 0;
let tracking = false;

function trackInput(): void {
  if (tracking) return;
  tracking = true;
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') lastTouch = Date.now();
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) lastKey = Date.now();
    },
    { capture: true, passive: true },
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(field);
    field.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
    }
  }
}

function ContextMenu({ place, onClose }: { place: Placement; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const origin = useRef<Element | null>(null);
  const [pos, setPos] = useState({ left: place.x, top: place.y });
  const openedAt = useRef(Date.now());

  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setPos({
      left: Math.max(EDGE, Math.min(place.x, window.innerWidth - box.width - EDGE)),
      top: Math.max(EDGE, Math.min(place.y, window.innerHeight - box.height - EDGE)),
    });
  }, [place]);

  useEffect(() => {
    origin.current = document.activeElement;
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const fresh = () => place.touch === true && Date.now() - openedAt.current < GRACE_MS;
    const away = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return;
      if (e.type === 'contextmenu' && fresh()) {
        e.preventDefault();
        return;
      }
      onClose();
    };
    const dismiss = () => {
      if (!fresh()) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('contextmenu', away, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('contextmenu', away, true);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
      const back = origin.current;
      if (place.keyboard && back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, [onClose, place.keyboard]);

  const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      list[(i + list.length) % list.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(-1);
    else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Acciones de la nota"
      className="cmenu pop"
      style={pos}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {place.entries.map((entry) => (
        <button
          key={entry.id}
          type="button"
          role="menuitem"
          className={`cmi ${entry.danger ? 'danger' : ''}`}
          onClick={() => {
            onClose();
            entry.run();
          }}
        >
          {entry.icon}
          {entry.label}
        </button>
      ))}
    </div>,
    place.host ?? document.body,
  );
}

export function useContextMenu(entries: (selection: string) => MenuEntry[], disabled = false, longPress = false) {
  const [place, setPlace] = useState<Placement | null>(null);
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const swallowAt = useRef(0);
  const build = useRef(entries);
  build.current = entries;

  useEffect(trackInput, []);

  const close = useCallback(() => setPlace(null), []);

  const onContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      if (disabled || (e.target as HTMLElement).closest(NATIVE)) return;
      const native = e.nativeEvent as { pointerType?: string; button?: number };
      const kind = native.pointerType;
      const touched = kind === 'touch' || (kind === undefined && Date.now() - lastTouch < TOUCH_GAP_MS);
      if (touched) {
        if (!longPress) return;
        e.preventDefault();
        if (Date.now() - swallowAt.current < SWALLOW_MS) return;
        swallowAt.current = Date.now();
        setPlace({ x: e.clientX, y: e.clientY, keyboard: false, touch: true, host: e.currentTarget.closest('dialog[open], main'), entries: build.current('') });
        return;
      }
      e.preventDefault();
      const keyboard = kind === '' || native.button === -1 || Date.now() - lastKey < KEY_GAP_MS || (e.clientX === 0 && e.clientY === 0);
      const box = (e.target as HTMLElement).getBoundingClientRect();
      const selected = window.getSelection();
      const picked = selected && !selected.isCollapsed && e.currentTarget.contains(selected.anchorNode) && e.currentTarget.contains(selected.focusNode) ? selected.toString().trim() : '';
      setPlace({ x: keyboard ? box.left + 12 : e.clientX, y: keyboard ? box.bottom : e.clientY, keyboard, host: e.currentTarget.closest('dialog[open], main'), entries: build.current(picked) });
    },
    [disabled, longPress],
  );

  const cancel = useCallback(() => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const touch = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      cancel();
      if (!longPress || disabled || e.pointerType !== 'touch' || (e.target as HTMLElement).closest(NATIVE)) return;
      const el = e.currentTarget;
      const x = e.clientX;
      const y = e.clientY;
      const timer = setTimeout(() => {
        press.current = null;
        swallowAt.current = Date.now();
        navigator.vibrate?.(10);
        setPlace({ x, y, keyboard: false, touch: true, host: el.closest('dialog[open], main'), entries: build.current('') });
      }, LONG_PRESS_MS);
      press.current = { x, y, timer };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_SLOP) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e: ReactMouseEvent<HTMLElement>) => {
      if (Date.now() - swallowAt.current < SWALLOW_MS) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };

  return { onContextMenu, touch, node: place ? <ContextMenu place={place} onClose={close} /> : null };
}
