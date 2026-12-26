'use client';

import { useSyncExternalStore } from 'react';

export interface KeyboardState {
  inset: number;
  top: number;
}

interface VirtualKeyboardApi extends EventTarget {
  overlaysContent: boolean;
  boundingRect: DOMRect;
}

const idle: KeyboardState = { inset: 0, top: 0 };
const listeners = new Set<() => void>();
let state = idle;
let stop: (() => void) | null = null;

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=button]):not([type=submit]),textarea,[contenteditable=""],[contenteditable="true"]';

const keyboardApi = (): VirtualKeyboardApi | null => {
  const vk = (navigator as unknown as { virtualKeyboard?: VirtualKeyboardApi }).virtualKeyboard;
  return vk ?? null;
};

const publish = (next: KeyboardState) => {
  if (next.inset === state.inset && next.top === state.top) return;
  state = next;
  const root = document.documentElement;
  root.style.setProperty('--kb', `${next.inset}px`);
  if (next.inset > 0) root.dataset.kb = '';
  else delete root.dataset.kb;
  listeners.forEach((l) => l());
};

const reveal = () => {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !el.matches(FIELD) || el.closest('dialog')) return;
  const limit = window.innerHeight - state.inset - 12;
  const gap = el.getBoundingClientRect().bottom - limit;
  if (gap <= 0) return;
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
      node.scrollTop += gap;
      return;
    }
  }
};

export function startKeyboard(): () => void {
  if (stop) return stop;
  const vk = keyboardApi();
  const vv = window.visualViewport;
  const overlay = vk !== null;
  if (vk) vk.overlaysContent = true;

  const read = () => {
    if (vk) {
      publish({ inset: Math.max(0, Math.round(vk.boundingRect.height)), top: 0 });
      return;
    }
    if (!vv || window.innerHeight - vv.height <= 120) {
      publish(idle);
      return;
    }
    publish({ inset: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)), top: Math.round(vv.offsetTop) });
  };

  const settle = () => {
    read();
    if (overlay) requestAnimationFrame(reveal);
  };

  const focus = () => {
    setTimeout(settle, 60);
    setTimeout(settle, 320);
  };

  read();
  vk?.addEventListener('geometrychange', settle);
  vv?.addEventListener('resize', read);
  vv?.addEventListener('scroll', read);
  document.addEventListener('focusin', focus);
  stop = () => {
    vk?.removeEventListener('geometrychange', settle);
    vv?.removeEventListener('resize', read);
    vv?.removeEventListener('scroll', read);
    document.removeEventListener('focusin', focus);
    stop = null;
    publish(idle);
  };
  return stop;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useKeyboard(): KeyboardState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => idle,
  );
}
