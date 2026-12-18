export type KeyAction =
  | { type: 'play' }
  | { type: 'record' }
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'seek'; seconds: number }
  | { type: 'arm'; index: number }
  | { type: 'mute' }
  | { type: 'solo' }
  | { type: 'track' }
  | { type: 'metronome' }
  | { type: 'count' }
  | { type: 'monitor' }
  | { type: 'loop' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'split' }
  | { type: 'delete' }
  | { type: 'export' }
  | { type: 'help' }
  | { type: 'zoom'; factor: number };

export interface KeyInput {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
}

const ZOOM_STEP = 1.4;

export function keyAction(input: KeyInput, recording: boolean): KeyAction | null {
  if (input.alt) return null;
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  if (input.ctrl) {
    if (recording) return null;
    if (key === 'z') return input.shift ? { type: 'redo' } : { type: 'undo' };
    if (key === 'y') return { type: 'redo' };
    if (key === 'e') return { type: 'export' };
    return null;
  }
  if (key === ' ' || key === 'Spacebar') return { type: 'play' };
  if (key === 'r') return { type: 'record' };
  if (recording) return null;
  if (key === 'Home') return { type: 'start' };
  if (key === 'End') return { type: 'end' };
  if (key === 'ArrowLeft') return { type: 'seek', seconds: input.shift ? -1 : -5 };
  if (key === 'ArrowRight') return { type: 'seek', seconds: input.shift ? 1 : 5 };
  if (key.length === 1 && key >= '1' && key <= '9') return { type: 'arm', index: Number(key) - 1 };
  if (key === 'm') return { type: 'mute' };
  if (key === 's') return { type: 'solo' };
  if (key === 'n') return { type: 'track' };
  if (key === 'k') return { type: 'metronome' };
  if (key === 'c') return { type: 'count' };
  if (key === 'e') return { type: 'monitor' };
  if (key === 'l') return { type: 'loop' };
  if (key === 'd') return { type: 'split' };
  if (key === 'Delete' || key === 'Backspace') return { type: 'delete' };
  if (key === '?') return { type: 'help' };
  if (key === '+' || key === '=') return { type: 'zoom', factor: ZOOM_STEP };
  if (key === '-' || key === '_') return { type: 'zoom', factor: 1 / ZOOM_STEP };
  return null;
}

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset'].includes(type);
}
