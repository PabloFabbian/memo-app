type Field = HTMLInputElement | HTMLTextAreaElement;

export function clearField(field: Field | null | undefined, clear: () => void): void {
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  if (!field || !touch || document.activeElement !== field) {
    clear();
    return;
  }
  field.blur();
  clear();
  requestAnimationFrame(() => field.focus({ preventScroll: true }));
}
