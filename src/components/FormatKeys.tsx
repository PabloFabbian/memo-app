'use client';

import { useEffect } from 'react';
import { shortcutFor, toggleLines, toggleWrap, type Edit } from '@/lib/formatEdit';

type Field = HTMLInputElement | HTMLTextAreaElement;

function formattable(target: EventTarget | null): target is Field {
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled && target.dataset.plain === undefined;
  if (target instanceof HTMLInputElement) return target.type === 'text' && !target.readOnly && !target.disabled && target.dataset.plain === undefined;
  return false;
}

function assign(field: Field, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function apply(field: Field, edit: Edit) {
  const old = field.value;
  if (edit.value !== old) {
    if (field.maxLength > 0 && edit.value.length > field.maxLength) return;
    const limit = Math.min(old.length, edit.value.length);
    let head = 0;
    while (head < limit && old[head] === edit.value[head]) head += 1;
    let tail = 0;
    while (tail < limit - head && old[old.length - 1 - tail] === edit.value[edit.value.length - 1 - tail]) tail += 1;
    const insert = edit.value.slice(head, edit.value.length - tail);
    field.setSelectionRange(head, old.length - tail);
    const done = insert === '' ? document.execCommand('delete') : document.execCommand('insertText', false, insert);
    if (!done || field.value !== edit.value) assign(field, edit.value);
  }
  field.setSelectionRange(edit.start, edit.end);
}

export function FormatKeys() {
  useEffect(() => {
    const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || !formattable(e.target)) return;
      const shortcut = shortcutFor(e, mac);
      if (!shortcut) return;
      e.preventDefault();
      const field = e.target;
      const start = field.selectionStart ?? field.value.length;
      const end = field.selectionEnd ?? start;
      apply(field, shortcut.type === 'wrap' ? toggleWrap(field.value, start, end, shortcut.mark) : toggleLines(field.value, start, end, shortcut.kind));
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return null;
}
