'use client';

import { useEffect } from 'react';
import { startKeyboard } from '@/lib/client/keyboard';

export function KeyboardGuard() {
  useEffect(() => startKeyboard(), []);
  return null;
}
